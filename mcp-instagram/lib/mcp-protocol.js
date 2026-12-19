'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getConfig, summarizeConfig } = require('./env.js');
const { assertValidJpegBuffer, decodeDataUrlToJpegBuffer } = require('./hosting.js');
const { verifyInstagramAccount, publishToInstagram } = require('./instagram.js');
const { listDrafts, loadDraft } = require('./drafts.js');

const SERVER_INFO = {
    name: 'atelier-instagram-mcp',
    version: '1.0.0'
};

const MCP_TOOLS = [
    {
        name: 'instagram_status',
        description: 'Verifica la configuración local (sin revelar secretos), el proveedor HTTPS temporal y, si hay token configurado, consulta el @username y el cupo de publicación diario en la Instagram Graph API oficial.',
        inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
        }
    },
    {
        name: 'instagram_publish_carousel',
        description: 'Publica un carrusel de 2 a 10 placas JPEG (o 1 sola imagen en modo feed) en la cuenta profesional de Instagram. Acepta URLs HTTPS públicas, data URLs JPEG o rutas locales a archivos .jpg/.jpeg.',
        inputSchema: {
            type: 'object',
            properties: {
                images: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 10,
                    description: 'Lista ordenada de placas: URL HTTPS, data URL JPEG o ruta absoluta/relativa a un archivo .jpg/.jpeg local.',
                    items: {
                        oneOf: [
                            { type: 'string' },
                            {
                                type: 'object',
                                properties: {
                                    source: { type: 'string', description: 'URL HTTPS, data URL JPEG o ruta local .jpg/.jpeg.' },
                                    alt_text: { type: 'string', description: 'Texto alternativo de accesibilidad (opcional).' },
                                    name: { type: 'string', description: 'Nombre de archivo opcional.' }
                                },
                                required: ['source'],
                                additionalProperties: false
                            }
                        ]
                    }
                },
                caption: {
                    type: 'string',
                    description: 'Texto/pie de foto del post (máx. 2200 caracteres).'
                },
                dry_run: {
                    type: 'boolean',
                    description: 'Si es true, solo valida las imágenes y el copy sin subir ni publicar nada.'
                }
            },
            required: ['images'],
            additionalProperties: false
        }
    },
    {
        name: 'instagram_publish_stories',
        description: 'Publica de 1 a 10 historias 9:16 (JPEG) en secuencia mediante la Instagram Graph API oficial.',
        inputSchema: {
            type: 'object',
            properties: {
                images: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 10,
                    items: { type: 'string' },
                    description: 'Lista ordenada de historias JPEG (URL HTTPS, data URL JPEG o ruta local .jpg/.jpeg).'
                },
                dry_run: {
                    type: 'boolean',
                    description: 'Si es true, solo valida las historias sin subir ni publicar.'
                }
            },
            required: ['images'],
            additionalProperties: false
        }
    },
    {
        name: 'instagram_list_drafts',
        description: 'Lista los borradores de carrusel/historias guardados por Atelier Modular en mcp-instagram/outbox/.',
        inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
        }
    },
    {
        name: 'instagram_publish_draft',
        description: 'Publica en Instagram un borrador guardado en mcp-instagram/outbox/ (usa draft_id="latest" para el más reciente).',
        inputSchema: {
            type: 'object',
            properties: {
                draft_id: {
                    type: 'string',
                    description: 'ID del borrador en outbox/ o "latest" para publicar el más reciente.'
                },
                caption: {
                    type: 'string',
                    description: 'Opcional: sobrescribe el caption guardado en manifest.json.'
                },
                dry_run: {
                    type: 'boolean',
                    description: 'Si es true, valida el borrador sin subir ni publicar.'
                }
            },
            additionalProperties: false
        }
    }
];

function resolveImageEntry(entry, index) {
    const isObj = entry && typeof entry === 'object';
    const raw = isObj ? String(entry.source || '').trim() : String(entry || '').trim();
    const altText = isObj ? String(entry.alt_text || entry.altText || '').trim() : '';
    const customName = isObj && entry.name ? String(entry.name) : null;

    if (!raw) {
        throw new Error(`La imagen ${index + 1} está vacía.`);
    }
    if (/^data:image\//i.test(raw)) {
        return {
            name: customName || `placa-${String(index + 1).padStart(2, '0')}.jpg`,
            altText,
            buffer: decodeDataUrlToJpegBuffer(raw, `imagen ${index + 1}`)
        };
    }
    if (/^https?:\/\//i.test(raw)) {
        return {
            name: customName || `placa-${String(index + 1).padStart(2, '0')}.jpg`,
            altText,
            url: raw
        };
    }

    const filePath = path.resolve(raw);
    if (!fs.existsSync(filePath)) {
        throw new Error(`No se encontró el archivo local para la imagen ${index + 1}: ${raw}`);
    }
    const buffer = assertValidJpegBuffer(fs.readFileSync(filePath), `imagen ${index + 1} (${path.basename(filePath)})`);
    return {
        name: customName || path.basename(filePath),
        altText,
        buffer
    };
}

function toolResult(payload, isError = false) {
    return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        ...(isError ? { isError: true } : {})
    };
}

function rpcResponse(id, result) {
    return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
    return { jsonrpc: '2.0', id, error: { code, message: String(message || 'Error') } };
}

function createMcpHandler({
    getConfigFn = getConfig,
    fetchImpl = fetch,
    sleepImpl,
    pollIntervalMs = 1500,
    outboxDir
} = {}) {
    async function callTool(name, args = {}) {
        const cfg = getConfigFn();
        const resolvedOutbox = outboxDir || cfg.outboxDir;

        if (name === 'instagram_status') {
            const summary = summarizeConfig(cfg);
            if (!cfg.igAccessToken) {
                return toolResult({ ok: false, config: summary, message: 'Falta configurar mcp-instagram/.env antes de publicar.' });
            }
            const account = await verifyInstagramAccount(cfg, { fetchImpl });
            return toolResult(account);
        }

        if (name === 'instagram_publish_carousel') {
            if (!Array.isArray(args.images) || !args.images.length) {
                throw new Error('Debes indicar al menos 1 imagen en "images".');
            }
            const slides = args.images.map((item, idx) => resolveImageEntry(item, idx));
            const mode = slides.length >= 2 ? 'carousel' : 'single';
            const res = await publishToInstagram({
                slides,
                caption: args.caption || '',
                mode,
                dryRun: Boolean(args.dry_run),
                cfg,
                fetchImpl,
                sleepImpl,
                pollIntervalMs
            });
            return toolResult(res);
        }

        if (name === 'instagram_publish_stories') {
            if (!Array.isArray(args.images) || !args.images.length) {
                throw new Error('Debes indicar al menos 1 historia en "images".');
            }
            const slides = args.images.map((item, idx) => resolveImageEntry(item, idx));
            const res = await publishToInstagram({
                slides,
                caption: '',
                mode: 'story',
                dryRun: Boolean(args.dry_run),
                cfg,
                fetchImpl,
                sleepImpl,
                pollIntervalMs
            });
            return toolResult(res);
        }

        if (name === 'instagram_list_drafts') {
            const drafts = listDrafts(resolvedOutbox);
            return toolResult({ ok: true, count: drafts.length, drafts });
        }

        if (name === 'instagram_publish_draft') {
            const draft = loadDraft(resolvedOutbox, args.draft_id || 'latest');
            const caption = args.caption !== undefined ? String(args.caption) : draft.caption;
            const res = await publishToInstagram({
                slides: draft.slides,
                caption,
                mode: draft.mode,
                dryRun: Boolean(args.dry_run),
                cfg,
                fetchImpl,
                sleepImpl,
                pollIntervalMs
            });
            return toolResult(Object.assign({}, res, { draftId: draft.id, title: draft.title }));
        }

        throw new Error(`Herramienta MCP desconocida: ${name}`);
    }

    async function handleMessage(msg) {
        if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
            return rpcError(null, -32600, 'Invalid Request');
        }
        // Notificaciones (sin id) no requieren respuesta
        if (msg.id === undefined || msg.id === null) {
            return null;
        }

        const method = msg.method;
        const params = msg.params || {};

        try {
            if (method === 'initialize') {
                return rpcResponse(msg.id, {
                    protocolVersion: params.protocolVersion || '2025-03-26',
                    capabilities: { tools: {} },
                    serverInfo: SERVER_INFO
                });
            }
            if (method === 'ping') {
                return rpcResponse(msg.id, {});
            }
            if (method === 'tools/list') {
                return rpcResponse(msg.id, { tools: MCP_TOOLS });
            }
            if (method === 'tools/call') {
                try {
                    const out = await callTool(params.name, params.arguments || {});
                    return rpcResponse(msg.id, out);
                } catch (err) {
                    return rpcResponse(msg.id, toolResult({ ok: false, error: (err && err.message) || 'Error ejecutando herramienta' }, true));
                }
            }
            return rpcError(msg.id, -32601, `Method not found: ${method}`);
        } catch (err) {
            return rpcError(msg.id, -32603, (err && err.message) || 'Internal error');
        }
    }

    return { handleMessage };
}

module.exports = {
    SERVER_INFO,
    MCP_TOOLS,
    resolveImageEntry,
    createMcpHandler
};
