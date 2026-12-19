// Elección de imágenes a partir de un texto (sin IA): se normalizan las palabras, se reducen a una raíz sencilla y se
// puntúan contra las etiquetas de cada imagen. Las etiquetas poco frecuentes en el banco pesan más (idf), el título cuenta
// menos que las etiquetas y la temática activa recibe una bonificación para mantener la coherencia del conjunto.
// Puro: sin DOM ni estado global.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const STOPWORDS = new Set((
        'a al algo ante asi aun aunque bajo cada como con contra cual cuando de del desde donde dos el ella ellas ello ellos en entre era eran es ese eso esta estan estas este esto estos fue fueron ha han hasta hay la las le les lo los mas me mi mis mucho muy ni no nos nuestra nuestro o os otra otro para pero poco por porque que quien se sea segun ser si sin sobre son su sus tambien tan tanto te tiene todo todos tu tus un una uno unos unas y ya ' +
        'the and of to in is for on with'
    ).split(/\s+/));

    /** Minúsculas, sin acentos y solo letras/números separados por un espacio. */
    function normalize(text) {
        return String(text == null ? '' : text)
            .toLowerCase()
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .replace(/[^a-z0-9ñ]+/g, ' ')
            .trim();
    }

    /** Raíz sencilla: sin plural y recortada a 6 letras (arquitectura ≈ arquitectonico, guitarra ≈ guitarrista). */
    function stem(word) {
        let w = word;
        if (w.length > 4 && w.endsWith('es')) w = w.slice(0, -2);
        else if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);
        return w.length > 6 ? w.slice(0, 6) : w;
    }

    /** Raíces (con su número de apariciones) de las palabras significativas de un texto. */
    function termCounts(text) {
        const counts = new Map();
        for (const word of normalize(text).split(' ')) {
            if (word.length < 3 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
            const s = stem(word);
            counts.set(s, (counts.get(s) || 0) + 1);
        }
        return counts;
    }

    /** Peso de cada raíz de etiqueta en el banco: las raras valen más (idf). */
    function buildIndex(bank) {
        const docFreq = new Map();
        const perImage = new Map();
        for (const img of bank) {
            const tagStems = new Set(img.tags.map(t => stem(normalize(t))).filter(Boolean));
            const titleStems = new Set([...termCounts(img.title).keys()].filter(s => !tagStems.has(s)));
            perImage.set(img.id, { tagStems, titleStems });
            for (const s of new Set([...tagStems, ...titleStems])) docFreq.set(s, (docFreq.get(s) || 0) + 1);
        }
        const n = bank.length;
        const idf = (s) => Math.log((n + 1) / ((docFreq.get(s) || 0) + 0.5));
        return { perImage, idf };
    }

    /**
     * Puntúa cada imagen del banco contra un texto.
     * Devuelve [{ image, score, matched }] ordenado de mayor a menor puntuación.
     *   theme: temática activa; themeBonus: puntos añadidos a sus imágenes.
     */
    function scoreImages(text, bank, { theme = null, themeBonus = 1.5 } = {}) {
        const terms = termCounts(text);
        const { perImage, idf } = buildIndex(bank);
        return bank.map(image => {
            const { tagStems, titleStems } = perImage.get(image.id);
            let score = 0;
            const matched = [];
            for (const [s, count] of terms) {
                const repeat = 1 + 0.3 * Math.log(count);
                if (tagStems.has(s)) { score += idf(s) * repeat; matched.push(s); }
                else if (titleStems.has(s)) { score += 0.5 * idf(s) * repeat; matched.push(s); }
            }
            const textScore = score;
            if (theme && image.theme === theme) score += themeBonus;
            return { image, score, textScore, matched };
        }).sort((a, b) => b.score - a.score);
    }

    /**
     * Elige 'count' imágenes distintas para un texto. rng() ∈ [0,1): con 0,5 no hay variación (determinista).
     * Con coincidencias, gana la mejor (con una variación leve entre las parecidas); sin ninguna, se elige al azar
     * entre las imágenes de la temática activa.
     */
    function pickImages(text, bank, { theme = null, count = 2, exclude = [], rng = Math.random, themeBonus = 1.5, jitter = 0.2 } = {}) {
        const blocked = new Set(exclude);
        const pool = bank.filter(img => !blocked.has(img.id));
        if (!pool.length || count <= 0) return [];

        const scored = scoreImages(text, pool, { theme, themeBonus });
        const anyTextMatch = scored.some(s => s.textScore > 0);
        const withJitter = scored.map(s => ({ ...s, rank: s.score * (1 + jitter * (rng() - 0.5) * 2) + (anyTextMatch ? 0 : rng() * 0.01) }));
        withJitter.sort((a, b) => b.rank - a.rank);
        return withJitter.slice(0, count).map(({ image, score, matched }) => ({ image, score, matched }));
    }

    return { normalize, stem, termCounts, scoreImages, pickImages, STOPWORDS };
});
