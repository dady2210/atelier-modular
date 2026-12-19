'use strict';

const readline = require('node:readline');
const { loadEnvFile, getConfig } = require('./lib/env.js');
const { createMcpHandler } = require('./lib/mcp-protocol.js');

loadEnvFile();

const handler = createMcpHandler({ getConfigFn: () => getConfig() });

const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity
});

let queue = Promise.resolve();

rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    queue = queue.then(async () => {
        let msg;
        try {
            msg = JSON.parse(trimmed);
        } catch (err) {
            process.stderr.write(`[atelier-instagram-mcp] JSON inválido recibido: ${err.message}\n`);
            process.stdout.write(JSON.stringify({
                jsonrpc: '2.0',
                id: null,
                error: { code: -32700, message: 'Parse error' }
            }) + '\n');
            return;
        }
        try {
            const response = await handler.handleMessage(msg);
            if (response !== null && response !== undefined) {
                process.stdout.write(JSON.stringify(response) + '\n');
            }
        } catch (err) {
            process.stderr.write(`[atelier-instagram-mcp] Error inesperado: ${err && err.message ? err.message : err}\n`);
        }
    });
});

process.on('unhandledRejection', (err) => {
    process.stderr.write(`[atelier-instagram-mcp] unhandledRejection: ${err && err.message ? err.message : err}\n`);
});
