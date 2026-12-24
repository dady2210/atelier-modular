'use strict';

// Servidor MCP de Atelier Modular (stdio). Herramientas: leer_feed, analizar, crear_piezas.
// Todo el stdout es protocolo; los avisos van a stderr.
const readline = require('node:readline');
const { createHandler } = require('./lib/mcp-core.js');
const { createTools } = require('./lib/tools.js');

// Los borradores usan la misma bandeja que el MCP de Instagram (mcp-instagram/outbox), para publicarlos después con él.
function saveDraftFn(draft) {
    const { loadEnvFile, getConfig } = require('../mcp-instagram/lib/env.js');
    const { saveDraft } = require('../mcp-instagram/lib/drafts.js');
    loadEnvFile();
    return saveDraft(getConfig().outboxDir, draft);
}

const handler = createHandler({
    serverInfo: { name: 'atelier-produccion-mcp', version: '1.0.0' },
    tools: createTools({ saveDraftFn })
});

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let queue = Promise.resolve();

rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    queue = queue.then(async () => {
        let msg;
        try { msg = JSON.parse(trimmed); }
        catch (err) {
            process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
            return;
        }
        try {
            const response = await handler.handleMessage(msg);
            if (response !== null && response !== undefined) process.stdout.write(JSON.stringify(response) + '\n');
        } catch (err) {
            process.stderr.write(`[atelier-produccion-mcp] ${err && err.message ? err.message : err}\n`);
        }
    });
});

process.on('unhandledRejection', (err) => process.stderr.write(`[atelier-produccion-mcp] unhandledRejection: ${err && err.message ? err.message : err}\n`));
