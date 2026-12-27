'use strict';

const crypto = require('node:crypto');

const MAX_IG_IMAGE_BYTES = 8 * 1024 * 1024;
const EXCLUDED_SIGN_KEYS = new Set(['file', 'cloud_name', 'resource_type', 'api_key', 'signature']);

function assertValidJpegBuffer(buffer, label = 'imagen') {
    if (!Buffer.isBuffer(buffer)) {
        throw new Error(`La ${label} no es un buffer binario válido.`);
    }
    if (buffer.length === 0) {
        throw new Error(`La ${label} está vacía.`);
    }
    if (buffer.length > MAX_IG_IMAGE_BYTES) {
        const mb = (buffer.length / (1024 * 1024)).toFixed(2);
        throw new Error(`La ${label} pesa ${mb} MB y supera el límite oficial de Instagram (8 MB).`);
    }
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
        throw new Error(`La ${label} no tiene cabecera JPEG válida (Instagram solo acepta JPEG).`);
    }
    return buffer;
}

function decodeDataUrlToJpegBuffer(dataUrl, label = 'imagen') {
    if (typeof dataUrl !== 'string') {
        throw new Error(`Data URL inválida para ${label}.`);
    }
    const match = /^data:image\/(?:jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
    if (!match) {
        throw new Error(`Formato no soportado en ${label}: se espera data:image/jpeg;base64,...`);
    }
    const buffer = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
    return assertValidJpegBuffer(buffer, label);
}

function signCloudinaryParams(params, apiSecret) {
    if (!apiSecret) throw new Error('Falta CLOUDINARY_API_SECRET para firmar la petición.');
    const toSign = Object.keys(params || {})
        .filter(k => !EXCLUDED_SIGN_KEYS.has(k) && params[k] !== undefined && params[k] !== null && String(params[k]) !== '')
        .sort()
        .map(k => `${k}=${String(params[k])}`)
        .join('&');
    return crypto.createHash('sha1').update(toSign + apiSecret).digest('hex');
}

function cleanBaseName(filename) {
    const base = String(filename || 'slide')
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
    return base || 'slide';
}

async function destroyFromCloudinary(publicId, cfg, { fetchImpl = fetch, nowSec = () => Math.floor(Date.now() / 1000), resourceType = 'image' } = {}) {
    const cl = cfg && cfg.cloudinary;
    if (!cl || !cl.cloudName || !cl.apiKey || !cl.apiSecret) {
        throw new Error('Configuración de Cloudinary incompleta para eliminar el temporal.');
    }
    if (!publicId) return { result: 'skipped' };

    const timestamp = String(nowSec());
    const params = {
        invalidate: 'true',
        public_id: publicId,
        timestamp
    };
    const signature = signCloudinaryParams(params, cl.apiSecret);
    const base = cl.apiBaseOverride || 'https://api.cloudinary.com';
    const url = `${base}/v1_1/${encodeURIComponent(cl.cloudName)}/${resourceType}/destroy`;

    const form = new FormData();
    form.append('public_id', publicId);
    form.append('invalidate', 'true');
    form.append('api_key', cl.apiKey);
    form.append('timestamp', timestamp);
    form.append('signature', signature);

    const res = await fetchImpl(url, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
        const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
        throw new Error(`No se pudo eliminar temporal en Cloudinary: ${msg}`);
    }
    return data;
}

async function uploadToCloudinary(buffer, filename, cfg, { fetchImpl = fetch, nowSec = () => Math.floor(Date.now() / 1000) } = {}) {
    assertValidJpegBuffer(buffer, filename || 'imagen');
    const cl = cfg && cfg.cloudinary;
    if (!cl || !cl.cloudName || !cl.apiKey || !cl.apiSecret) {
        throw new Error('Configuración de Cloudinary incompleta (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
    }

    const timestamp = String(nowSec());
    const suffix = crypto.randomBytes(4).toString('hex');
    const publicId = `${cleanBaseName(filename)}-${timestamp}-${suffix}`;
    const signParams = {
        public_id: publicId,
        timestamp
    };
    if (cl.folder) signParams.folder = cl.folder;
    const signature = signCloudinaryParams(signParams, cl.apiSecret);

    const base = cl.apiBaseOverride || 'https://api.cloudinary.com';
    const url = `${base}/v1_1/${encodeURIComponent(cl.cloudName)}/image/upload`;

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: 'image/jpeg' }), filename || `${publicId}.jpg`);
    form.append('api_key', cl.apiKey);
    form.append('timestamp', timestamp);
    form.append('public_id', publicId);
    if (cl.folder) form.append('folder', cl.folder);
    form.append('signature', signature);

    const res = await fetchImpl(url, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error || !data.secure_url) {
        const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
        throw new Error(`Error al subir a Cloudinary: ${msg}`);
    }

    const uploadedPublicId = data.public_id || (cl.folder ? `${cl.folder}/${publicId}` : publicId);
    return {
        provider: 'cloudinary',
        url: data.secure_url,
        publicId: uploadedPublicId,
        cleanup: () => destroyFromCloudinary(uploadedPublicId, cfg, { fetchImpl, nowSec })
    };
}

const MAX_IG_REEL_BYTES = 300 * 1024 * 1024; // límite de la API oficial para un reel

function assertValidMp4Buffer(buffer, label = 'video') {
    if (!Buffer.isBuffer(buffer)) throw new Error(`El ${label} no es un buffer binario válido.`);
    if (buffer.length === 0) throw new Error(`El ${label} está vacío.`);
    if (buffer.length > MAX_IG_REEL_BYTES) {
        throw new Error(`El ${label} pesa ${(buffer.length / (1024 * 1024)).toFixed(1)} MB y supera el límite de Instagram (300 MB).`);
    }
    // Un MP4/MOV empieza con una caja «ftyp» a partir del byte 4.
    if (buffer.length < 12 || buffer.toString('latin1', 4, 8) !== 'ftyp') {
        throw new Error(`El ${label} no parece un MP4 válido (Instagram pide MP4 o MOV).`);
    }
    return buffer;
}

/** Sube un MP4 a Cloudinary (recurso de tipo «video») y devuelve una URL pública temporal con su limpieza. */
async function uploadVideoToCloudinary(buffer, filename, cfg, { fetchImpl = fetch, nowSec = () => Math.floor(Date.now() / 1000) } = {}) {
    assertValidMp4Buffer(buffer, filename || 'video');
    const cl = cfg && cfg.cloudinary;
    if (!cl || !cl.cloudName || !cl.apiKey || !cl.apiSecret) {
        throw new Error('Configuración de Cloudinary incompleta (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
    }
    const timestamp = String(nowSec());
    const publicId = `${cleanBaseName(filename || 'reel')}-${timestamp}-${crypto.randomBytes(4).toString('hex')}`;
    const signParams = { public_id: publicId, timestamp };
    if (cl.folder) signParams.folder = cl.folder;
    const signature = signCloudinaryParams(signParams, cl.apiSecret);
    const base = cl.apiBaseOverride || 'https://api.cloudinary.com';
    const url = `${base}/v1_1/${encodeURIComponent(cl.cloudName)}/video/upload`;

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: 'video/mp4' }), filename || `${publicId}.mp4`);
    form.append('api_key', cl.apiKey);
    form.append('timestamp', timestamp);
    form.append('public_id', publicId);
    if (cl.folder) form.append('folder', cl.folder);
    form.append('signature', signature);

    const res = await fetchImpl(url, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error || !data.secure_url) {
        const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
        throw new Error(`Error al subir el video a Cloudinary: ${msg}`);
    }
    const uploadedPublicId = data.public_id || (cl.folder ? `${cl.folder}/${publicId}` : publicId);
    return {
        provider: 'cloudinary',
        url: data.secure_url,
        publicId: uploadedPublicId,
        cleanup: () => destroyFromCloudinary(uploadedPublicId, cfg, { fetchImpl, nowSec, resourceType: 'video' })
    };
}

/** Aloja un MP4 de forma temporal. Solo Cloudinary admite video; ImgBB es solo de imágenes. */
async function stageVideoBuffer(buffer, filename, cfg, opts = {}) {
    assertValidMp4Buffer(buffer, filename || 'video');
    if (cfg && cfg.mediaHost === 'cloudinary') return uploadVideoToCloudinary(buffer, filename, cfg, opts);
    throw new Error('Para publicar reels hace falta Cloudinary (MEDIA_HOST=cloudinary en mcp-instagram/.env): ImgBB no admite video.');
}

async function uploadToImgBB(buffer, filename, cfg, { fetchImpl = fetch } = {}) {
    assertValidJpegBuffer(buffer, filename || 'imagen');
    const ib = cfg && cfg.imgbb;
    if (!ib || !ib.apiKey) {
        throw new Error('Falta IMGBB_API_KEY para subir imágenes temporales a ImgBB.');
    }

    const base = ib.apiBaseOverride || 'https://api.imgbb.com';
    const params = new URLSearchParams({
        key: ib.apiKey,
        expiration: String(ib.expiration || 600)
    });
    const url = `${base}/1/upload?${params.toString()}`;

    const form = new FormData();
    form.append('image', buffer.toString('base64'));
    form.append('name', cleanBaseName(filename));

    const res = await fetchImpl(url, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    const imgUrl = data && data.data && data.data.url;
    if (!res.ok || data.success === false || !imgUrl) {
        const msg = (data && data.error && (data.error.message || data.error)) || `HTTP ${res.status}`;
        throw new Error(`Error al subir a ImgBB: ${msg}`);
    }

    return {
        provider: 'imgbb',
        url: imgUrl,
        deleteUrl: data.data.delete_url || null,
        expiresIn: ib.expiration || 600,
        cleanup: null
    };
}

async function stageImageBuffer(buffer, filename, cfg, opts = {}) {
    assertValidJpegBuffer(buffer, filename || 'imagen');
    if (cfg && cfg.mediaHost === 'cloudinary') {
        return uploadToCloudinary(buffer, filename, cfg, opts);
    }
    if (cfg && cfg.mediaHost === 'imgbb') {
        return uploadToImgBB(buffer, filename, cfg, opts);
    }
    throw new Error('No hay alojamiento HTTPS temporal configurado. Configurá Cloudinary o ImgBB en mcp-instagram/.env.');
}

module.exports = {
    MAX_IG_IMAGE_BYTES,
    assertValidJpegBuffer,
    decodeDataUrlToJpegBuffer,
    signCloudinaryParams,
    uploadToCloudinary,
    destroyFromCloudinary,
    uploadToImgBB,
    stageImageBuffer,
    MAX_IG_REEL_BYTES,
    assertValidMp4Buffer,
    uploadVideoToCloudinary,
    stageVideoBuffer
};
