// Generador QR puro (Versiones 1–4, Modo Byte, Corrección de Errores Nivel L, UTF-8) sin dependencias externas.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    // Tabla EC-L: [totalDataBytes, ecBytes] para un único bloque Reed-Solomon en versiones 1..4
    const QR_SPECS = {
        1: { size: 21, data: 19, ec: 7, align: [] },
        2: { size: 25, data: 34, ec: 10, align: [18] },
        3: { size: 29, data: 55, ec: 15, align: [22] },
        4: { size: 33, data: 80, ec: 20, align: [26] }
    };

    // Tablas GF(256) con polinomio primitivo 0x11d
    const GF_EXP = new Uint8Array(512);
    const GF_LOG = new Uint8Array(256);
    (() => {
        let x = 1;
        for (let i = 0; i < 255; i++) {
            GF_EXP[i] = x;
            GF_LOG[x] = i;
            x <<= 1;
            if (x & 0x100) x ^= 0x11d;
        }
        for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
    })();

    const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

    function rsGenerator(ecCount) {
        let g = [1];
        for (let i = 0; i < ecCount; i++) {
            const root = GF_EXP[i];
            const next = new Array(g.length + 1).fill(0);
            for (let j = 0; j < g.length; j++) {
                next[j] ^= g[j];
                next[j + 1] ^= gfMul(g[j], root);
            }
            g = next;
        }
        return g;
    }

    function rsComputeEc(data, ecCount) {
        const gen = rsGenerator(ecCount);
        const res = new Uint8Array(data.length + ecCount);
        res.set(data, 0);
        for (let i = 0; i < data.length; i++) {
            const factor = res[i];
            if (factor === 0) continue;
            for (let j = 0; j < gen.length; j++) {
                res[i + j] ^= gfMul(gen[j], factor);
            }
        }
        return Array.from(res.slice(data.length));
    }

    function encodeUtf8Bytes(str, maxBytes) {
        const s = String(str || '').trim() || 'https://atelier.local';
        let bytes;
        if (typeof TextEncoder !== 'undefined') {
            bytes = Array.from(new TextEncoder().encode(s));
        } else {
            bytes = Array.from(Buffer.from(s, 'utf8'));
        }
        return bytes.slice(0, maxBytes);
    }

    function buildCodewords(bytes, dataCap, ecCount) {
        const bits = [];
        const pushBits = (val, len) => {
            for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
        };
        pushBits(0b0100, 4); // Modo Byte
        pushBits(bytes.length, 8);
        for (const b of bytes) pushBits(b, 8);

        const maxBits = dataCap * 8;
        const term = Math.min(4, maxBits - bits.length);
        pushBits(0, term);
        while (bits.length % 8 !== 0) bits.push(0);

        const out = [];
        for (let i = 0; i < bits.length; i += 8) {
            let v = 0;
            for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
            out.push(v);
        }
        let padIdx = 0;
        while (out.length < dataCap) {
            out.push(padIdx % 2 === 0 ? 0xec : 0x11);
            padIdx++;
        }
        const ec = rsComputeEc(out, ecCount);
        return out.concat(ec);
    }

    function encodeFormatBits(mask) {
        // EC Level L = 01 (2 bits) + mask (3 bits) -> BCH(15,5) con g(x)=0x537, XOR 0x5412
        const data = (0b01 << 3) | (mask & 7);
        let rem = data << 10;
        for (let i = 14; i >= 10; i--) {
            if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
        }
        return ((data << 10) | rem) ^ 0x5412;
    }

    function makeBaseGrid(version) {
        const spec = QR_SPECS[version];
        const size = spec.size;
        const modules = Array.from({ length: size }, () => new Array(size).fill(false));
        const fixed = Array.from({ length: size }, () => new Array(size).fill(false));

        const setFixed = (r, c, val) => {
            if (r < 0 || c < 0 || r >= size || c >= size) return;
            modules[r][c] = !!val;
            fixed[r][c] = true;
        };

        const placeFinder = (r0, c0) => {
            for (let r = -1; r <= 7; r++) {
                for (let c = -1; c <= 7; c++) {
                    const rr = r0 + r, cc = c0 + c;
                    if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
                    const inEdge = r === -1 || r === 7 || c === -1 || c === 7;
                    const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
                    const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
                    setFixed(rr, cc, !inEdge && (onBorder || inCore));
                }
            }
        };

        placeFinder(0, 0);
        placeFinder(0, size - 7);
        placeFinder(size - 7, 0);

        // Patrón de alineación (esquina inferior derecha para V2–V4)
        for (const cr of spec.align) {
            for (let r = -2; r <= 2; r++) {
                for (let c = -2; c <= 2; c++) {
                    const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
                    setFixed(cr + r, cr + c, dark);
                }
            }
        }

        // Bandas de sincronización y módulo oscuro obligatorio
        for (let i = 8; i < size - 8; i++) {
            setFixed(6, i, i % 2 === 0);
            setFixed(i, 6, i % 2 === 0);
        }
        setFixed(4 * version + 9, 8, true);

        // Reservar zonas de formato para colocar tras evaluar máscara
        for (let i = 0; i < 9; i++) {
            if (i !== 6) fixed[8][i] = true;
            if (i !== 6) fixed[i][8] = true;
        }
        for (let i = 0; i < 8; i++) fixed[8][size - 1 - i] = true;
        for (let i = 0; i < 7; i++) fixed[size - 1 - i][8] = true;

        return { size, modules, fixed };
    }

    function applyFormatBits(modules, size, mask) {
        const fmt = encodeFormatBits(mask);
        const bit = (i) => Boolean((fmt >> i) & 1);
        for (let i = 0; i <= 5; i++) modules[8][i] = bit(14 - i);
        modules[8][7] = bit(8);
        modules[8][8] = bit(7);
        modules[7][8] = bit(6);
        for (let i = 0; i <= 5; i++) modules[5 - i][8] = bit(5 - i);
        for (let i = 0; i < 7; i++) modules[size - 1 - i][8] = bit(14 - i);
        for (let i = 0; i < 8; i++) modules[8][size - 8 + i] = bit(7 - i);
    }

    const MASK_FNS = [
        (r, c) => (r + c) % 2 === 0,
        (r) => r % 2 === 0,
        (_, c) => c % 3 === 0,
        (r, c) => (r + c) % 3 === 0,
        (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
        (r, c) => ((r * c) % 2 + (r * c) % 3) === 0,
        (r, c) => (((r * c) % 2 + (r * c) % 3) % 2) === 0,
        (r, c) => (((r + c) % 2 + (r * c) % 3) % 2) === 0
    ];

    function maskPenalty(modules, size) {
        let p = 0;
        for (let r = 0; r < size; r++) {
            let run = 1;
            for (let c = 1; c < size; c++) {
                if (modules[r][c] === modules[r][c - 1]) run++;
                else { if (run >= 5) p += 3 + (run - 5); run = 1; }
            }
            if (run >= 5) p += 3 + (run - 5);
        }
        for (let c = 0; c < size; c++) {
            let run = 1;
            for (let r = 1; r < size; r++) {
                if (modules[r][c] === modules[r - 1][c]) run++;
                else { if (run >= 5) p += 3 + (run - 5); run = 1; }
            }
            if (run >= 5) p += 3 + (run - 5);
        }
        for (let r = 0; r < size - 1; r++) {
            for (let c = 0; c < size - 1; c++) {
                const v = modules[r][c];
                if (v === modules[r + 1][c] && v === modules[r][c + 1] && v === modules[r + 1][c + 1]) p += 3;
            }
        }
        return p;
    }

    /** Genera matriz booleana QR (V1–V4, EC-L) para texto/URLs arbitrarios. */
    function generateQrMatrix(text) {
        const bytes = encodeUtf8Bytes(text, 78);
        let version = 4;
        for (const v of [1, 2, 3, 4]) {
            if (bytes.length <= QR_SPECS[v].data - 2) { version = v; break; }
        }
        const spec = QR_SPECS[version];
        const words = buildCodewords(bytes, spec.data, spec.ec);
        const bitStream = [];
        for (const w of words) {
            for (let b = 7; b >= 0; b--) bitStream.push((w >> b) & 1);
        }

        let best = null;
        for (let mask = 0; mask < 8; mask++) {
            const { size, modules, fixed } = makeBaseGrid(version);
            let bi = 0;
            let upward = true;
            for (let col = size - 1; col > 0; col -= 2) {
                if (col === 6) col--;
                for (let step = 0; step < size; step++) {
                    const row = upward ? size - 1 - step : step;
                    for (const c of [col, col - 1]) {
                        if (fixed[row][c]) continue;
                        let bit = bi < bitStream.length ? bitStream[bi++] : 0;
                        if (MASK_FNS[mask](row, c)) bit ^= 1;
                        modules[row][c] = Boolean(bit);
                    }
                }
                upward = !upward;
            }
            applyFormatBits(modules, size, mask);
            const score = maskPenalty(modules, size);
            if (!best || score < best.score) best = { version, size, modules, mask, score };
        }
        return { version: best.version, size: best.size, modules: best.modules, mask: best.mask };
    }

    return { generateQrMatrix, QR_SPECS, encodeFormatBits };
});
