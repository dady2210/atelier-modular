'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_ENV_PATH = path.join(__dirname, '..', '.env');
const DEFAULT_OUTBOX_DIR = path.join(__dirname, '..', 'outbox');

function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
}

function parseEnvText(text) {
    const out = {};
    if (typeof text !== 'string') return out;
    const lines = text.split(/\r?\n/);
    for (const rawLine of lines) {
        let line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        if (line.startsWith('export ')) line = line.slice(7).trim();
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
        let val = line.slice(eq + 1).trim();
        if (val.length >= 2 && ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))) {
            const quote = val[0];
            val = val.slice(1, -1);
            if (quote === '"') {
                val = val
                    .replace(/\\n/g, '\n')
                    .replace(/\\r/g, '\r')
                    .replace(/\\t/g, '\t')
                    .replace(/\\"/g, '"')
                    .replace(/\\\\/g, '\\');
            }
        } else {
            const commentIdx = val.indexOf(' #');
            if (commentIdx >= 0) val = val.slice(0, commentIdx).trim();
        }
        out[key] = val;
    }
    return out;
}

function loadEnvFile(envPath = DEFAULT_ENV_PATH) {
    if (!envPath || !fs.existsSync(envPath)) return { loaded: false, path: envPath, count: 0 };
    const text = fs.readFileSync(envPath, 'utf8');
    const parsed = parseEnvText(text);
    let count = 0;
    for (const [key, value] of Object.entries(parsed)) {
        if (process.env[key] === undefined) {
            process.env[key] = value;
            count++;
        }
    }
    return { loaded: true, path: envPath, count };
}

function getConfig(env = process.env) {
    const igAccessToken = String(env.IG_ACCESS_TOKEN || '').trim();
    const igUserId = String(env.IG_USER_ID || '').trim();
    const rawHost = String(env.IG_API_HOST || 'auto').trim().toLowerCase();
    let igApiHost;
    if (rawHost === 'instagram' || rawHost === 'facebook') {
        igApiHost = rawHost;
    } else {
        igApiHost = igAccessToken.startsWith('IG') ? 'instagram' : 'facebook';
    }
    const igApiVersion = String(env.IG_API_VERSION || 'v22.0').trim() || 'v22.0';
    const igApiBaseOverride = String(env.IG_API_BASE_OVERRIDE || '').trim().replace(/\/+$/, '');

    const cloudinary = {
        cloudName: String(env.CLOUDINARY_CLOUD_NAME || '').trim(),
        apiKey: String(env.CLOUDINARY_API_KEY || '').trim(),
        apiSecret: String(env.CLOUDINARY_API_SECRET || '').trim(),
        folder: String(env.CLOUDINARY_FOLDER || 'atelier-modular-temp').trim(),
        autoDelete: String(env.CLOUDINARY_AUTO_DELETE || 'true').trim().toLowerCase() !== 'false',
        apiBaseOverride: String(env.CLOUDINARY_API_BASE_OVERRIDE || '').trim().replace(/\/+$/, '')
    };

    const rawExp = parseInt(String(env.IMGBB_EXPIRATION || '600'), 10);
    const imgbb = {
        apiKey: String(env.IMGBB_API_KEY || '').trim(),
        expiration: clamp(Number.isFinite(rawExp) ? rawExp : 600, 60, 15552000),
        apiBaseOverride: String(env.IMGBB_API_BASE_OVERRIDE || '').trim().replace(/\/+$/, '')
    };

    const hasCloudinary = !!(cloudinary.cloudName && cloudinary.apiKey && cloudinary.apiSecret);
    const hasImgbb = !!imgbb.apiKey;
    const rawMediaHost = String(env.MEDIA_HOST || 'auto').trim().toLowerCase();
    let mediaHost = 'none';
    if (rawMediaHost === 'cloudinary') {
        mediaHost = hasCloudinary ? 'cloudinary' : 'none';
    } else if (rawMediaHost === 'imgbb') {
        mediaHost = hasImgbb ? 'imgbb' : 'none';
    } else if (hasCloudinary) {
        mediaHost = 'cloudinary';
    } else if (hasImgbb) {
        mediaHost = 'imgbb';
    }

    const bridgeHost = String(env.BRIDGE_HOST || '127.0.0.1').trim() || '127.0.0.1';
    const parsedPort = parseInt(String(env.BRIDGE_PORT || '3847'), 10);
    const bridgePort = Number.isFinite(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 3847;
    const outboxDir = env.IG_OUTBOX_DIR ? path.resolve(String(env.IG_OUTBOX_DIR)) : DEFAULT_OUTBOX_DIR;

    return {
        igAccessToken,
        igUserId,
        igApiHost,
        igApiVersion,
        igApiBaseOverride,
        cloudinary,
        imgbb,
        mediaHost,
        bridgeHost,
        bridgePort,
        outboxDir
    };
}

function summarizeConfig(cfg) {
    const hasInstagramToken = Boolean(cfg && cfg.igAccessToken);
    const hasIgUserId = Boolean(cfg && cfg.igUserId);
    const mediaHost = (cfg && cfg.mediaHost) || 'none';
    const mediaHostConfigured = mediaHost === 'cloudinary' || mediaHost === 'imgbb';
    const missing = [];
    if (!hasInstagramToken) missing.push('IG_ACCESS_TOKEN');
    if (!hasIgUserId) missing.push('IG_USER_ID');
    if (!mediaHostConfigured) {
        missing.push('Alojamiento HTTPS temporal (CLOUDINARY_* o IMGBB_API_KEY)');
    }
    return {
        hasInstagramToken,
        hasIgUserId,
        apiHost: (cfg && cfg.igApiHost) || 'facebook',
        apiVersion: (cfg && cfg.igApiVersion) || 'v22.0',
        mediaHost,
        mediaHostConfigured,
        cloudinaryAutoDelete: Boolean(cfg && cfg.cloudinary && cfg.cloudinary.autoDelete),
        readyToPublish: missing.length === 0,
        missing
    };
}

module.exports = {
    DEFAULT_ENV_PATH,
    DEFAULT_OUTBOX_DIR,
    parseEnvText,
    loadEnvFile,
    getConfig,
    summarizeConfig
};
