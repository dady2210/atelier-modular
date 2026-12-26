// Vectoriza el logo (oscuro sobre claro): escala x3 suave y marching squares con interpolación → contornos suaves.
const fs = require('fs');
const cdp = require('D:/TIPOGRAFIA/tests/e2e/cdp.js');
const fn = `async (src, esc, thr) => {
  const im = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
  const w = im.naturalWidth * esc, h = im.naturalHeight * esc;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.filter = 'blur(' + (esc * 0.35) + 'px)'; g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const W = w + 2, H = h + 2, gray = new Float32Array(W * H).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; gray[(y + 1) * W + x + 1] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
  const val = (x, y) => gray[y * W + x];
  const pts = {}, adj = {};
  const ptH = (x, y) => { const k = 'h' + x + ',' + y; if (!pts[k]) { const a = val(x, y), b = val(x + 1, y), t = (thr - a) / (b - a); pts[k] = [x + t, y]; } return k; };
  const ptV = (x, y) => { const k = 'v' + x + ',' + y; if (!pts[k]) { const a = val(x, y), b = val(x, y + 1), t = (thr - a) / (b - a); pts[k] = [x, y + t]; } return k; };
  const link = (a, b) => { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const code = (val(x, y) < thr ? 8 : 0) | (val(x + 1, y) < thr ? 4 : 0) | (val(x + 1, y + 1) < thr ? 2 : 0) | (val(x, y + 1) < thr ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const T = () => ptH(x, y), R = () => ptV(x + 1, y), B = () => ptH(x, y + 1), L = () => ptV(x, y);
    const S = { 1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[T, R]], 5: [[T, L], [B, R]], 6: [[T, B]], 7: [[T, L]], 8: [[T, L]], 9: [[T, B]], 10: [[T, R], [L, B]], 11: [[T, R]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]] }[code];
    S.forEach(([p, q]) => link(p(), q()));
  }
  const vis = new Set(), loops = [];
  for (const k0 of Object.keys(adj)) {
    if (vis.has(k0)) continue;
    const loop = []; let prev = null, cur = k0;
    while (cur && !vis.has(cur)) { vis.add(cur); loop.push(pts[cur]); const nx = adj[cur].find(n => n !== prev && !vis.has(n)); prev = cur; cur = nx; }
    if (loop.length > 8) loops.push(loop.map(p => [Math.round((p[0] - 1) / esc * 100) / 100, Math.round((p[1] - 1) / esc * 100) / 100]));
  }
  return { w: im.naturalWidth, h: im.naturalHeight, loops };
}`;
(async () => {
  const b = await cdp.launch({ width: 600, height: 600 });
  await b.send('Page.navigate', { url: 'about:blank' }); await b.sleep(400);
  const src = 'data:image/jpeg;base64,' + fs.readFileSync((process.argv[3] || 'D:/TIPOGRAFIA/biblioteca-kron/marca/logo-instagram.jpg')).toString('base64');
  const r = JSON.parse(await b.evaluate('(async()=>JSON.stringify(await (' + fn + ')(' + JSON.stringify(src) + ',4,128)))()'));
  b.close();
  fs.writeFileSync(process.argv[2] || 'D:/TIPOGRAFIA/kit-marca/fuente/trazo-bruto.json', JSON.stringify(r));
  console.log(r.w, r.h, 'bucles', r.loops.length, r.loops.map(l => l.length).join(','));
})();
