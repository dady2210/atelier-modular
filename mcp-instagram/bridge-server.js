'use strict';

const { loadEnvFile, getConfig, summarizeConfig } = require('./lib/env.js');
const { createBridgeServer } = require('./lib/bridge.js');

const envInfo = loadEnvFile();
const cfg = getConfig();
const summary = summarizeConfig(cfg);

const server = createBridgeServer({ getConfigFn: () => getConfig() });

server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
        console.error(`El puerto ${cfg.bridgePort} ya está en uso. ¿Ya tenés abierto otro puente local?`);
    } else {
        console.error('Error iniciando el puente de Instagram:', err && err.message ? err.message : err);
    }
    process.exit(1);
});

server.listen(cfg.bridgePort, cfg.bridgeHost, () => {
    const addr = server.address();
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(' Atelier Modular — Puente local de Instagram Graph API');
    console.log(` URL local:      http://${cfg.bridgeHost}:${addr.port}`);
    console.log(` Archivo .env:   ${envInfo.loaded ? 'cargado' : 'no encontrado (copiá .env.example → .env)'}`);
    console.log(` API Meta:       ${summary.apiHost} (${summary.apiVersion})`);
    console.log(` Hosting HTTPS:  ${summary.mediaHostConfigured ? summary.mediaHost : 'sin configurar'}`);
    console.log(` Estado:         ${summary.readyToPublish ? 'LISTO para publicar' : 'FALTA configurar: ' + summary.missing.join(', ')}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
});
