'use strict';

// Núcleo mínimo del protocolo MCP sobre JSON-RPC 2.0 (stdio, un mensaje por línea). Sin dependencias.
// Mismo contrato que mcp-instagram/lib/mcp-protocol.js, pero sin atarlo a unas herramientas concretas.

function rpcResponse(id, result) { return { jsonrpc: '2.0', id, result }; }
function rpcError(id, code, message) { return { jsonrpc: '2.0', id, error: { code, message: String(message || 'Error') } }; }

function toolResult(payload, isError = false) {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    return { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) };
}

/**
 * tools: [{ name, description, inputSchema, run(args) → Promise<objeto | string> }]
 * Un fallo dentro de una herramienta se devuelve como resultado con isError (no rompe la sesión).
 */
function createHandler({ serverInfo, tools }) {
    const byName = new Map(tools.map(t => [t.name, t]));
    const listing = tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));

    async function handleMessage(msg) {
        if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return rpcError(null, -32600, 'Invalid Request');
        if (msg.id === undefined || msg.id === null) return null; // notificaciones: sin respuesta
        const params = msg.params || {};
        try {
            if (msg.method === 'initialize') {
                return rpcResponse(msg.id, { protocolVersion: params.protocolVersion || '2025-03-26', capabilities: { tools: {} }, serverInfo });
            }
            if (msg.method === 'ping') return rpcResponse(msg.id, {});
            if (msg.method === 'tools/list') return rpcResponse(msg.id, { tools: listing });
            if (msg.method === 'tools/call') {
                const tool = byName.get(params.name);
                if (!tool) return rpcResponse(msg.id, toolResult({ ok: false, error: `Herramienta desconocida: ${params.name}` }, true));
                try {
                    return rpcResponse(msg.id, toolResult(await tool.run(params.arguments || {})));
                } catch (err) {
                    return rpcResponse(msg.id, toolResult({ ok: false, error: (err && err.message) || 'Error ejecutando la herramienta' }, true));
                }
            }
            return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
        } catch (err) {
            return rpcError(msg.id, -32603, (err && err.message) || 'Internal error');
        }
    }

    return { handleMessage };
}

module.exports = { createHandler, toolResult, rpcResponse, rpcError };
