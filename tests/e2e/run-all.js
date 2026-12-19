// Ejecuta todas las pruebas en navegador (Chrome headless por CDP) y resume el resultado.
// Requisitos: Chrome/Chromium (CHROME_PATH si no está en la ruta habitual) y conexión a internet
// (Tailwind, fuentes y librerías vienen de CDN). Uso: npm run test:e2e [filtro]
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const filter = process.argv[2];
const suites = fs.readdirSync(__dirname)
    .filter(f => f.endsWith('.js') && !['cdp.js', 'run-all.js'].includes(f) && (!filter || f.includes(filter)))
    .sort();

let failed = 0;
const summary = [];
for (const file of suites) {
    process.stdout.write('\n━━ ' + file + ' ━━\n');
    const r = spawnSync(process.execPath, [path.join(__dirname, file)], { encoding: 'utf8', timeout: 8 * 60 * 1000 });
    const out = (r.stdout || '') + (r.stderr || '');
    process.stdout.write(out.split('\n').filter(l => /^(FAIL|RESULTADO|FALLO)/.test(l.trim())).join('\n') + '\n');
    const m = out.match(/RESULTADO: (\d+) ok, (\d+) fallos/);
    const bad = !m || m[2] !== '0' || r.status !== 0;
    if (bad) failed++;
    summary.push([file, m ? m[1] + ' ok, ' + m[2] + ' fallos' : 'sin resultado (¿error o tiempo agotado?)']);
}
console.log('\n══ Resumen ══');
summary.forEach(([f, s]) => console.log(f.padEnd(34), s));
process.exit(failed ? 1 : 0);
