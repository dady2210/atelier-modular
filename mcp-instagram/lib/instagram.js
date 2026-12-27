'use strict';

const { summarizeConfig } = require('./env.js');
const { assertValidJpegBuffer, assertValidMp4Buffer, stageImageBuffer, stageVideoBuffer } = require('./hosting.js');

const MAX_CAPTION_CHARS = 2200;
const MAX_CAROUSEL_ITEMS = 10;
const DEFAULT_SLEEP = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function resolveApiBase(cfg) {
    if (cfg && cfg.igApiBaseOverride) return cfg.igApiBaseOverride.replace(/\/+$/, '');
    const version = (cfg && cfg.igApiVersion) || 'v22.0';
    const host = (cfg && cfg.igApiHost) === 'instagram' ? 'graph.instagram.com' : 'graph.facebook.com';
    return `https://${host}/${version}`;
}

function isPublicHttpsUrl(value) {
    if (typeof value !== 'string') return false;
    try {
        const u = new URL(value.trim());
        return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
        return false;
    }
}

function inferMode(slides, requestedMode) {
    if (requestedMode === 'carousel' || requestedMode === 'single' || requestedMode === 'story') {
        return requestedMode;
    }
    return Array.isArray(slides) && slides.length >= 2 ? 'carousel' : 'single';
}

function validatePublishPayload({ slides, caption = '', mode } = {}) {
    if (!Array.isArray(slides) || slides.length === 0) {
        throw new Error('Debes enviar al menos una placa para publicar.');
    }
    const resolvedMode = inferMode(slides, mode);
    const captionStr = String(caption || '');
    if (captionStr.length > MAX_CAPTION_CHARS) {
        throw new Error(`El copy tiene ${captionStr.length} caracteres y supera el límite de Instagram (${MAX_CAPTION_CHARS}).`);
    }

    if (resolvedMode === 'carousel' && (slides.length < 2 || slides.length > MAX_CAROUSEL_ITEMS)) {
        throw new Error(`Un carrusel en la API oficial de Instagram requiere entre 2 y ${MAX_CAROUSEL_ITEMS} placas (recibidas: ${slides.length}).`);
    }
    if (resolvedMode === 'single' && slides.length !== 1) {
        throw new Error(`El modo "single" acepta exactamente 1 placa (recibidas: ${slides.length}).`);
    }
    if (resolvedMode === 'story' && (slides.length < 1 || slides.length > MAX_CAROUSEL_ITEMS)) {
        throw new Error(`El modo "story" admite entre 1 y ${MAX_CAROUSEL_ITEMS} placas (recibidas: ${slides.length}).`);
    }

    let totalBytes = 0;
    for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s || typeof s !== 'object') {
            throw new Error(`La placa ${i + 1} no tiene un formato válido.`);
        }
        const hasUrl = typeof s.url === 'string' && s.url.trim().length > 0;
        const hasBuf = s.buffer !== undefined && s.buffer !== null;
        if (hasUrl) {
            if (!isPublicHttpsUrl(s.url)) {
                throw new Error(`La URL de la placa ${i + 1} no es válida.`);
            }
            const parsed = new URL(s.url.trim());
            if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
                throw new Error(`La URL pública de la placa ${i + 1} debe usar HTTPS.`);
            }
        } else if (hasBuf) {
            assertValidJpegBuffer(s.buffer, `placa ${i + 1}`);
            totalBytes += s.buffer.length;
        } else {
            throw new Error(`La placa ${i + 1} no incluye ni buffer JPEG ni URL pública.`);
        }
    }

    return {
        mode: resolvedMode,
        slideCount: slides.length,
        captionLength: captionStr.length,
        totalBytes
    };
}

function sanitizeErrorMessage(msg, token) {
    let out = String(msg || 'Error desconocido');
    if (token && token.length >= 6) {
        out = out.split(token).join('[REDACTED]');
    }
    return out;
}

async function graphJson(url, { method = 'GET', token, body, fetchImpl = fetch } = {}) {
    const headers = {
        Authorization: `Bearer ${token}`
    };
    const init = { method, headers };
    if (method === 'POST' && body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
    }
    const res = await fetchImpl(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || (data && data.error)) {
        const errObj = data && data.error;
        const detail = errObj
            ? `${errObj.message || 'Error de Graph API'}${errObj.code ? ` (código ${errObj.code})` : ''}${errObj.error_subcode ? `/${errObj.error_subcode}` : ''}`
            : `HTTP ${res.status}`;
        throw new Error(sanitizeErrorMessage(detail, token));
    }
    return data;
}

async function pollContainerStatus(containerId, cfg, { fetchImpl = fetch, sleepImpl = DEFAULT_SLEEP, maxAttempts = 20, intervalMs = 1500 } = {}) {
    const base = resolveApiBase(cfg);
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const data = await graphJson(
            `${base}/${encodeURIComponent(containerId)}?fields=status_code,status`,
            { method: 'GET', token: cfg.igAccessToken, fetchImpl }
        );
        const statusCode = data && data.status_code;
        if (!statusCode || statusCode === 'FINISHED' || statusCode === 'PUBLISHED') {
            return { id: containerId, statusCode: statusCode || 'FINISHED' };
        }
        if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
            const extra = data.status ? `: ${data.status}` : '';
            throw new Error(`El contenedor ${containerId} falló con estado ${statusCode}${extra}`);
        }
        if (attempt < maxAttempts) {
            await sleepImpl(intervalMs);
        }
    }
    throw new Error(`Tiempo de espera agotado esperando procesamiento del contenedor ${containerId}.`);
}

async function verifyInstagramAccount(cfg, { fetchImpl = fetch } = {}) {
    const summary = summarizeConfig(cfg);
    if (!cfg || !cfg.igAccessToken) {
        return { ok: false, configured: false, error: 'Falta IG_ACCESS_TOKEN en mcp-instagram/.env.', config: summary };
    }

    const base = resolveApiBase(cfg);
    let account;
    const isInstagramHost = cfg.igApiHost === 'instagram';
    if (cfg.igUserId) {
        const fields = isInstagramHost
            ? 'id,username,name,account_type,media_count'
            : 'id,username,name,media_count';
        account = await graphJson(
            `${base}/${encodeURIComponent(cfg.igUserId)}?fields=${fields}`,
            { method: 'GET', token: cfg.igAccessToken, fetchImpl }
        );
    } else if (isInstagramHost) {
        account = await graphJson(
            `${base}/me?fields=user_id,username,account_type`,
            { method: 'GET', token: cfg.igAccessToken, fetchImpl }
        );
    } else {
        return { ok: false, configured: false, error: 'Falta IG_USER_ID en mcp-instagram/.env.', config: summary };
    }

    let quota = null;
    const quotaId = cfg.igUserId || account.user_id || account.id;
    if (quotaId) {
        try {
            const qData = await graphJson(
                `${base}/${encodeURIComponent(quotaId)}/content_publishing_limit?fields=config,quota_usage`,
                { method: 'GET', token: cfg.igAccessToken, fetchImpl }
            );
            const row = Array.isArray(qData.data) ? qData.data[0] : qData;
            if (row) {
                quota = {
                    usage: row.quota_usage ?? null,
                    total: (row.config && row.config.quota_total) ?? null
                };
            }
        } catch {
            // Best effort: algunos tokens/cuentas no habilitan el endpoint de cupo
        }
    }

    return {
        ok: true,
        configured: summary.readyToPublish,
        account: {
            id: account.id || account.user_id || cfg.igUserId,
            username: account.username || null,
            name: account.name || null,
            accountType: account.account_type || null,
            mediaCount: account.media_count ?? null
        },
        quota,
        config: summary
    };
}

async function fetchPermalinkBestEffort(mediaId, cfg, fetchImpl) {
    try {
        const base = resolveApiBase(cfg);
        const info = await graphJson(
            `${base}/${encodeURIComponent(mediaId)}?fields=id,permalink,timestamp`,
            { method: 'GET', token: cfg.igAccessToken, fetchImpl }
        );
        return info && info.permalink ? info.permalink : null;
    } catch {
        return null;
    }
}

async function publishToInstagram({
    slides,
    caption = '',
    mode,
    dryRun = false,
    keepTempImages = false,
    cfg,
    fetchImpl = fetch,
    sleepImpl = DEFAULT_SLEEP,
    pollIntervalMs = 1500
} = {}) {
    const validation = validatePublishPayload({ slides, caption, mode });
    const summary = summarizeConfig(cfg);
    if (dryRun) {
        return {
            ok: true,
            dryRun: true,
            mode: validation.mode,
            slideCount: validation.slideCount,
            captionLength: validation.captionLength,
            totalBytes: validation.totalBytes,
            mediaHost: cfg ? cfg.mediaHost : 'none',
            readyToPublish: summary.readyToPublish,
            missing: summary.missing
        };
    }

    if (!cfg || !cfg.igAccessToken || !cfg.igUserId) {
        throw new Error(`Configuración de Instagram incompleta. Faltan: ${summary.missing.join(', ')}.`);
    }

    const base = resolveApiBase(cfg);
    const userPath = `${base}/${encodeURIComponent(cfg.igUserId)}`;
    const staged = [];
    const cleanupWarnings = [];
    const cleanedPublicIds = [];

    try {
        const mediaUrls = [];
        for (let i = 0; i < slides.length; i++) {
            const s = slides[i];
            if (typeof s.url === 'string' && s.url.trim()) {
                mediaUrls.push({ url: s.url.trim(), altText: String(s.altText || '').trim(), provider: 'external' });
            } else {
                const up = await stageImageBuffer(s.buffer, s.name || `placa-${String(i + 1).padStart(2, '0')}.jpg`, cfg, { fetchImpl });
                staged.push(up);
                mediaUrls.push({ url: up.url, altText: String(s.altText || '').trim(), provider: up.provider });
            }
        }

        const captionStr = String(caption || '');
        if (validation.mode === 'carousel') {
            const childIds = [];
            for (let i = 0; i < mediaUrls.length; i++) {
                const item = mediaUrls[i];
                const childBody = {
                    image_url: item.url,
                    is_carousel_item: true
                };
                if (item.altText) childBody.alt_text = item.altText;
                const childRes = await graphJson(`${userPath}/media`, {
                    method: 'POST',
                    token: cfg.igAccessToken,
                    body: childBody,
                    fetchImpl
                });
                if (!childRes || !childRes.id) {
                    throw new Error(`Meta no devolvió ID para la placa hija ${i + 1}.`);
                }
                await pollContainerStatus(childRes.id, cfg, { fetchImpl, sleepImpl, intervalMs: pollIntervalMs });
                childIds.push(String(childRes.id));
            }

            const parentBody = {
                media_type: 'CAROUSEL',
                children: childIds.join(',')
            };
            if (captionStr) parentBody.caption = captionStr;

            const parentRes = await graphJson(`${userPath}/media`, {
                method: 'POST',
                token: cfg.igAccessToken,
                body: parentBody,
                fetchImpl
            });
            if (!parentRes || !parentRes.id) {
                throw new Error('Meta no devolvió ID para el contenedor padre CAROUSEL.');
            }
            await pollContainerStatus(parentRes.id, cfg, { fetchImpl, sleepImpl, intervalMs: pollIntervalMs });

            const publishRes = await graphJson(`${userPath}/media_publish`, {
                method: 'POST',
                token: cfg.igAccessToken,
                body: { creation_id: String(parentRes.id) },
                fetchImpl
            });
            const postId = String(publishRes.id);
            const permalink = await fetchPermalinkBestEffort(postId, cfg, fetchImpl);

            return {
                ok: true,
                dryRun: false,
                mode: 'carousel',
                slideCount: childIds.length,
                childIds,
                containerId: String(parentRes.id),
                postId,
                permalink,
                stagedProvider: staged.length ? staged[0].provider : 'external',
                cleanupWarnings,
                cleanedPublicIds
            };
        }

        if (validation.mode === 'single') {
            const item = mediaUrls[0];
            const body = { image_url: item.url };
            if (captionStr) body.caption = captionStr;
            if (item.altText) body.alt_text = item.altText;

            const containerRes = await graphJson(`${userPath}/media`, {
                method: 'POST',
                token: cfg.igAccessToken,
                body,
                fetchImpl
            });
            if (!containerRes || !containerRes.id) {
                throw new Error('Meta no devolvió ID para el contenedor de imagen.');
            }
            await pollContainerStatus(containerRes.id, cfg, { fetchImpl, sleepImpl, intervalMs: pollIntervalMs });

            const publishRes = await graphJson(`${userPath}/media_publish`, {
                method: 'POST',
                token: cfg.igAccessToken,
                body: { creation_id: String(containerRes.id) },
                fetchImpl
            });
            const postId = String(publishRes.id);
            const permalink = await fetchPermalinkBestEffort(postId, cfg, fetchImpl);

            return {
                ok: true,
                dryRun: false,
                mode: 'single',
                slideCount: 1,
                containerId: String(containerRes.id),
                postId,
                permalink,
                stagedProvider: staged.length ? staged[0].provider : 'external',
                cleanupWarnings,
                cleanedPublicIds
            };
        }

        // Modo story: 1..10 historias secuenciales
        const postIds = [];
        for (let i = 0; i < mediaUrls.length; i++) {
            const item = mediaUrls[i];
            const containerRes = await graphJson(`${userPath}/media`, {
                method: 'POST',
                token: cfg.igAccessToken,
                body: {
                    media_type: 'STORIES',
                    image_url: item.url
                },
                fetchImpl
            });
            if (!containerRes || !containerRes.id) {
                throw new Error(`Meta no devolvió ID para la historia ${i + 1}.`);
            }
            await pollContainerStatus(containerRes.id, cfg, { fetchImpl, sleepImpl, intervalMs: pollIntervalMs });

            const publishRes = await graphJson(`${userPath}/media_publish`, {
                method: 'POST',
                token: cfg.igAccessToken,
                body: { creation_id: String(containerRes.id) },
                fetchImpl
            });
            postIds.push(String(publishRes.id));
        }

        return {
            ok: true,
            dryRun: false,
            mode: 'story',
            slideCount: postIds.length,
            postIds,
            postId: postIds[0] || null,
            permalink: null,
            stagedProvider: staged.length ? staged[0].provider : 'external',
            cleanupWarnings,
            cleanedPublicIds
        };
    } finally {
        const shouldCleanup = Boolean(cfg && cfg.cloudinary && cfg.cloudinary.autoDelete && !keepTempImages);
        if (shouldCleanup) {
            for (const item of staged) {
                if (typeof item.cleanup === 'function') {
                    try {
                        await item.cleanup();
                        if (item.publicId) cleanedPublicIds.push(item.publicId);
                    } catch (err) {
                        cleanupWarnings.push(sanitizeErrorMessage(err && err.message, cfg.igAccessToken));
                    }
                }
            }
        }
    }
}

/**
 * Publica un Reel por la API oficial: aloja el MP4 (y la portada, si hay) en una URL pública temporal, crea el contenedor
 * REELS, espera a que Instagram termine de procesar el video (puede tardar minutos) y publica. Con dryRun solo valida.
 */
async function publishReelToInstagram({
    video,
    cover,
    caption = '',
    shareToFeed = true,
    dryRun = false,
    keepTempImages = false,
    cfg,
    fetchImpl = fetch,
    sleepImpl = DEFAULT_SLEEP,
    pollIntervalMs = 5000,
    pollMaxAttempts = 72
} = {}) {
    if (!video || (!video.url && !video.buffer)) throw new Error('Falta el video del reel (buffer MP4 o URL pública).');
    const captionStr = String(caption || '');
    if (captionStr.length > MAX_CAPTION_CHARS) {
        throw new Error(`El copy tiene ${captionStr.length} caracteres y supera el límite de Instagram (${MAX_CAPTION_CHARS}).`);
    }
    if (video.url) {
        if (!isPublicHttpsUrl(video.url) || new URL(video.url.trim()).protocol !== 'https:') throw new Error('La URL pública del video debe usar HTTPS.');
    } else assertValidMp4Buffer(video.buffer, 'video del reel');
    if (cover && cover.buffer) assertValidJpegBuffer(cover.buffer, 'portada del reel');

    const summary = summarizeConfig(cfg);
    const totalBytes = (video.buffer ? video.buffer.length : 0) + (cover && cover.buffer ? cover.buffer.length : 0);
    const alojaVideo = !!(cfg && cfg.mediaHost === 'cloudinary') || !!video.url;
    if (dryRun) {
        return {
            ok: true, dryRun: true, mode: 'reel', captionLength: captionStr.length, totalBytes,
            mediaHost: cfg ? cfg.mediaHost : 'none',
            readyToPublish: summary.readyToPublish && alojaVideo,
            missing: summary.missing.concat(alojaVideo ? [] : ['MEDIA_HOST=cloudinary (los reels necesitan alojar el video)'])
        };
    }
    if (!cfg || !cfg.igAccessToken || !cfg.igUserId) throw new Error(`Configuración de Instagram incompleta. Faltan: ${summary.missing.join(', ')}.`);

    const base = resolveApiBase(cfg), userPath = `${base}/${encodeURIComponent(cfg.igUserId)}`;
    const staged = [], cleanupWarnings = [], cleanedPublicIds = [];
    try {
        let videoUrl = video.url ? video.url.trim() : '';
        if (!videoUrl) { const up = await stageVideoBuffer(video.buffer, video.name || 'reel.mp4', cfg, { fetchImpl }); staged.push(up); videoUrl = up.url; }
        const body = { media_type: 'REELS', video_url: videoUrl, share_to_feed: shareToFeed !== false };
        if (captionStr) body.caption = captionStr;
        if (cover && cover.url) body.cover_url = cover.url;
        else if (cover && cover.buffer) { const up = await stageImageBuffer(cover.buffer, cover.name || 'portada.jpg', cfg, { fetchImpl }); staged.push(up); body.cover_url = up.url; }

        const containerRes = await graphJson(`${userPath}/media`, { method: 'POST', token: cfg.igAccessToken, body, fetchImpl });
        if (!containerRes || !containerRes.id) throw new Error('Meta no devolvió ID para el contenedor del reel.');
        await pollContainerStatus(containerRes.id, cfg, { fetchImpl, sleepImpl, intervalMs: pollIntervalMs, maxAttempts: pollMaxAttempts });

        const publishRes = await graphJson(`${userPath}/media_publish`, { method: 'POST', token: cfg.igAccessToken, body: { creation_id: String(containerRes.id) }, fetchImpl });
        const postId = String(publishRes.id);
        return { ok: true, dryRun: false, mode: 'reel', containerId: String(containerRes.id), postId, permalink: await fetchPermalinkBestEffort(postId, cfg, fetchImpl), cleanupWarnings, cleanedPublicIds };
    } finally {
        if (cfg && cfg.cloudinary && cfg.cloudinary.autoDelete && !keepTempImages) {
            for (const item of staged) {
                if (typeof item.cleanup === 'function') {
                    try { await item.cleanup(); if (item.publicId) cleanedPublicIds.push(item.publicId); }
                    catch (err) { cleanupWarnings.push(sanitizeErrorMessage(err && err.message, cfg.igAccessToken)); }
                }
            }
        }
    }
}

const MEDIA_FIELDS ='id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{media_type,media_url,thumbnail_url}';

// Lee las publicaciones propias (solo lectura), de la más nueva a la más vieja.
async function listMedia(cfg, { limit = 30, fetchImpl = fetch } = {}) {
    if (!cfg || !cfg.igAccessToken) throw new Error('Falta IG_ACCESS_TOKEN en mcp-instagram/.env.');
    const base = resolveApiBase(cfg);
    const owner = cfg.igUserId ? encodeURIComponent(cfg.igUserId) : 'me';
    const out = [];
    let after = '';
    while (out.length < limit) {
        const pageSize = Math.min(25, limit - out.length);
        const url = `${base}/${owner}/media?fields=${encodeURIComponent(MEDIA_FIELDS)}&limit=${pageSize}${after ? `&after=${encodeURIComponent(after)}` : ''}`;
        const page = await graphJson(url, { method: 'GET', token: cfg.igAccessToken, fetchImpl });
        const rows = Array.isArray(page.data) ? page.data : [];
        out.push(...rows);
        after = page.paging && page.paging.cursors && page.paging.next ? page.paging.cursors.after : '';
        if (!rows.length || !after) break;
    }
    return out.slice(0, limit);
}

module.exports = {
    listMedia,
    MAX_CAPTION_CHARS,
    MAX_CAROUSEL_ITEMS,
    resolveApiBase,
    validatePublishPayload,
    graphJson,
    pollContainerStatus,
    verifyInstagramAccount,
    publishToInstagram,
    publishReelToInstagram
};
