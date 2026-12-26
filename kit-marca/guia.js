'use strict';
// Genera kit-marca/guia-de-marca.html: la guía de identidad visual de KRON. Uso: node kit-marca/guia.js
const fs = require('node:fs');
const path = require('node:path');
const { PROPUESTAS, esquemas, COL } = require('./generar.js');

const logo = (id, esq, px) => `<svg viewBox="0 0 400 400" width="${px}" height="${px}" role="img" aria-label="Logo KRON">${PROPUESTAS[id](esquemas[esq])}</svg>`;
const tarjeta = (fondo, esq, id, px, nota) => `<figure style="margin:0"><div style="background:${fondo};border-radius:14px;display:grid;place-items:center;padding:22px">${logo(id, esq, px)}</div><figcaption>${nota}</figcaption></figure>`;
const el = (n) => `<figure style="margin:0"><div class="el"><img src="elementos/${n}.svg" alt="${n}"></div><figcaption>${n}</figcaption></figure>`;
const color = (hex, nombre, uso, txt) => `<div class="sw" style="background:${hex};color:${txt}"><b>${nombre}</b>${hex}<br><small>${uso}</small></div>`;

const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Guía de marca · KRON</title>
<style>
:root{--negro:#0e0e10;--papel:#f1eee6;--naranja:#f26a21;--dorado:#e0a526;--cian:#21a08a;--gris:#222226;--suave:#b9b5aa}
*{box-sizing:border-box}body{margin:0;background:var(--negro);color:var(--papel);font:16px/1.6 Inter,Helvetica,Arial,sans-serif}
main{max-width:1000px;margin:0 auto;padding:48px 20px 100px}
h1{font-size:clamp(38px,7vw,68px);line-height:1;margin:0 0 10px;letter-spacing:-.03em;font-weight:800}h1 em{color:var(--naranja);font-style:normal}
h2{font-size:28px;margin:64px 0 6px;font-weight:800;letter-spacing:-.02em;display:flex;gap:12px;align-items:baseline}h2 span{color:var(--naranja);font:700 13px 'JetBrains Mono',monospace;letter-spacing:.1em}
h3{font-size:16px;margin:26px 0 6px;color:var(--dorado)}p{max-width:720px}.suave{color:var(--suave)}.mono{font-family:'JetBrains Mono',ui-monospace,monospace}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));margin:16px 0}figcaption{font:12px/1.4 'JetBrains Mono',monospace;color:var(--suave);margin-top:6px}
.sw{border-radius:14px;padding:54px 14px 12px;font:13px/1.35 'JetBrains Mono',monospace}.sw b{display:block;font:800 16px Inter,Helvetica,sans-serif}
.el{background:#17171a;border-radius:14px;padding:14px;display:grid;place-items:center;height:140px}.el img{max-width:100%;max-height:112px}
.caja{background:var(--gris);border-radius:14px;padding:16px 18px}.si{border-left:4px solid var(--cian)}.no{border-left:4px solid var(--naranja)}
table{width:100%;border-collapse:collapse;margin:12px 0}th,td{text-align:left;padding:9px 10px;border-bottom:1px solid #333;vertical-align:top;font-size:15px}th{color:var(--suave);font:600 12px 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.08em}
.ej{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}.ej img{width:100%;border-radius:10px;display:block}
.espec{background:#17171a;border-radius:14px;padding:24px;display:flex;gap:28px;flex-wrap:wrap;align-items:center}
ul{padding-left:20px}li{margin:4px 0}code{background:#222226;padding:1px 6px;border-radius:5px;font-size:14px}
</style></head><body><main>
<p class="mono" style="color:var(--naranja);letter-spacing:.12em;font-size:13px;font-weight:700">GUÍA DE MARCA · KRON STUDIO · v1 · LOGO A ELEGIDO</p>
<h1>Letras a mano.<br><em>Herramientas</em> con IA.</h1>
<p class="suave" style="font-size:19px">Todo lo que hace que una pieza se reconozca como KRON: logo, color, tipografía, elementos gráficos y cómo se arma una placa. Los archivos están al lado de esta página y Atelier los usa solo.</p>

<h2><span>01</span> El logo</h2>
<p>Una <b>K gótica dibujada a mano entre corchetes</b>. Cuenta lo que haces en un símbolo: <b>la letra a mano y el código</b>. Los corchetes son el lenguaje de la programación; la K es oficio.</p>
<h3>Qué cambia respecto al logo actual</h3>
<div class="grid">
  <div class="caja"><b>Peso coherente.</b> Los corchetes pasan de un trazo intermedio (ni grueso como el asta de la K ni fino como sus remates) al <b>peso del asta de la K</b>.</div>
  <div class="caja"><b>Terminales de pluma.</b> Los extremos se cortan en diagonal, al ángulo de la pluma ancha de la K, en vez de cortes rectos de tipografía de sistema.</div>
  <div class="caja"><b>K más grande.</b> Pasa del 61 % al 70 % del alto de los corchetes y se lee a 24 px. Antes el tamaño de avatar la dejaba pequeña.</div>
  <div class="caja"><b>Un solo trazo vectorial.</b> La K se vectorizó desde la imagen de Instagram (320 px). <b>Conviene reemplazarla por tu archivo original</b> si lo tienes (ver abajo).</div>
</div>
<h3>Versiones</h3>
<div class="grid">
  ${tarjeta('#f1eee6', 'negro', 'A', 200, '<b>principal</b> · fondo claro. Úsala por defecto y en avatares.')}
  ${tarjeta('#0e0e10', 'papel', 'A', 200, '<b>principal</b> · fondo negro.')}
  ${tarjeta('#f26a21', 'negro', 'A', 200, '<b>principal</b> · fondo naranja.')}
  ${tarjeta('#0e0e10', 'papel', 'C', 200, '<b>herramienta</b> · con cursor naranja. Solo en piezas de herramientas, sobre negro o papel.')}
  ${tarjeta('#f1eee6', 'negro', 'B', 200, '<b>ornamental</b> · remates en rombo. Solo grande (≥ 120 px): sellos y portadas.')}
</div>
<div class="espec"><div style="background:var(--papel);border-radius:50%;width:140px;height:140px;display:grid;place-items:center;overflow:hidden"><svg viewBox="0 0 400 400" width="140" height="140"><g transform="translate(200 200) scale(.66) translate(-200 -200)">${PROPUESTAS.A(esquemas.negro)}</g></svg></div>
<div style="max-width:520px"><b>Avatar.</b> <code>logo/avatar-negro.png</code>, <code>avatar-naranja.png</code> y <code>avatar-papel.png</code> (1080 px) ya llevan el logo al 62 % del lienzo para que el recorte circular de Instagram no toque los corchetes.</div></div>
<h3>Espacio y tamaño mínimo</h3>
<ul><li><b>Espacio libre:</b> un cuarto del alto del logo por todos los lados. Nada (texto, imágenes) dentro de ese margen.</li>
<li><b>Tamaño mínimo:</b> 24 px de alto para la versión principal. La herramienta, 40 px. La ornamental, 120 px.</li>
<li><b>No:</b> estirar, girar, recolorear fuera de la paleta, poner sombra, ni colocar la K sin los corchetes (salvo como sello dentro de un círculo).</li></ul>
<p class="suave">Archivos: <code>logo/principal-*.svg</code>, <code>herramienta-*.svg</code>, <code>ornamental-*.svg</code>, <code>horizontal-*.svg</code>. Las propuestas de trabajo están en <code>logo/propuestas/</code> y la comparativa en <code>logo/comparativa.html</code>.</p>

<h2><span>02</span> Color</h2>
<div class="grid">
  ${color('#0e0e10', 'Negro tinta', 'base · fondos', '#f1eee6').replace('class="sw"', 'class="sw" style="border:1px solid #444"')}
  ${color('#f1eee6', 'Papel', 'base clara · texto', '#0e0e10')}
  ${color('#f26a21', 'Naranja KRON', 'acento principal', '#0e0e10')}
  ${color('#e0a526', 'Dorado', 'apoyo de obra', '#0e0e10')}
  ${color('#21a08a', 'Cian', 'apoyo de herramientas', '#0e0e10')}
</div>
<ul><li><b>60 / 30 / 10:</b> 60 % base (negro o papel), 30 % naranja, 10 % dorado o cian.</li>
<li><b>Una base y un acento por placa.</b> El color avisa de qué trata: obra = negro + dorado; herramienta = papel o negro + cian; proceso = papel + naranja.</li>
<li><b>Tus letterings conservan sus colores.</b> El sistema los rodea, no los recolorea.</li></ul>

<h2><span>03</span> Tipografía</h2>
<table><tr><th>Uso</th><th>Fuente</th><th>Reglas</th></tr>
<tr><td><b>Titulares</b></td><td style="font:800 22px Inter,Helvetica,sans-serif">Inter ExtraBold</td><td>MAYÚSCULAS, interlínea .95, tracking −0,02 em. Máximo 8 palabras por placa.</td></tr>
<tr><td><b>Texto</b></td><td style="font:500 17px Inter,Helvetica,sans-serif">Inter Regular / Medium</td><td>Va en la leyenda del post, no en la imagen.</td></tr>
<tr><td><b>Datos y marco</b></td><td class="mono" style="font-weight:700">JetBrains Mono Bold</td><td>MAYÚSCULAS, tracking .08 em. Cabecera, contador, @usuario y etiquetas (el lado «código» de la marca).</td></tr>
<tr><td><b>Gótica</b></td><td>Tu lettering</td><td><b>No hay fuente gótica de catálogo en el sistema.</b> La gótica es la K del logo y tus piezas; mezclar una fuente gótica genérica la diluye.</td></tr></table>

<h2><span>04</span> Elementos gráficos</h2>
<p>Vectores SVG en los colores de la marca (<code>elementos/</code>). Son los mismos que dibuja el collage de Atelier.</p>
<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">
${['asterisco-naranja','mancha-naranja','mancha-negro','mancha-dorado','mancha-cian','garabato-papel','flecha-papel','registro-papel','cursor-naranja','barras-naranja','puntos-semitono-naranja','rejilla-papel','esquinas-corchete-papel','esquinas-corchete-naranja'].map(el).join('')}
</div>
<ul><li><b>Esquinas de corchete</b> sustituyen a las cruces de registro: repiten la idea del logo en cada placa.</li>
<li><b>Manchas orgánicas</b> contra la rigidez de la rejilla: letra a mano frente a código.</li>
<li>Máximo <b>tres elementos por placa</b>. Si la imagen ya está llena, uno solo.</li></ul>

<h2><span>05</span> Cómo se arma una placa</h2>
<div class="ej">
  <figure style="margin:0"><img src="ejemplos/obra-arco.jpg" alt=""><figcaption>Obra · arco, dorado y sello [K]</figcaption></figure>
  <figure style="margin:0"><img src="ejemplos/obra-rejilla.jpg" alt=""><figcaption>Obra · rejilla y mancha naranja</figcaption></figure>
  <figure style="margin:0"><img src="ejemplos/herramienta-portada.jpg" alt=""><figcaption>Herramienta · portada en banda</figcaption></figure>
  <figure style="margin:0"><img src="ejemplos/herramienta-ventana.jpg" alt=""><figcaption>Herramienta · marco de ventana y cian</figcaption></figure>
  <figure style="margin:0"><img src="ejemplos/proceso-boceto.jpg" alt=""><figcaption>Proceso · boceto en arco</figcaption></figure>
</div>
<table><tr><th>Zona</th><th>Regla</th></tr>
<tr><td>Cabecera</td><td>«KRON» a la izquierda, barra de progreso en naranja y contador «01 / 06».</td></tr>
<tr><td>Imagen</td><td>Entre el 60 y el 100 % de la placa. Una sola idea visual.</td></tr>
<tr><td>Titular</td><td>En una <b>banda propia</b> bajo la imagen. Solo la portada puede ir encima, y sobre un degradado.</td></tr>
<tr><td>Pie</td><td>«@kronstudio.ar» a la izquierda y la indicación de avance («DESLIZÁ →») a la derecha.</td></tr>
<tr><td>Cierre</td><td>La firma KRON va en la leyenda, con una llamada a la acción clara.</td></tr></table>

<h2><span>06</span> Voz y firma</h2>
<div class="grid">
  <div class="caja si"><b>Sí</b><br>Directo, de oficio, en primera persona. «Dibujo letras a mano.» «Las uso yo primero.» Frases cortas y concretas.</div>
  <div class="caja no"><b>No</b><br>Promesas de gurú («cambia tu vida», «el secreto»), jerga vacía, signos de exclamación en serie.</div>
</div>
<ul><li><b>Se firma como KRON.</b> Cada leyenda termina con «KRON · Letras a mano. Herramientas con IA.» (ya configurado).</li>
<li><b>Cuatro hashtags</b> fijos como máximo: <code>#lettering #calligraffiti #diseñográfico #kronstudio</code>.</li>
<li>La obra puede llevar tu firma de artista dentro de la imagen; el perfil y el texto, KRON.</li></ul>

<h2><span>07</span> Antes de publicar</h2>
<ul><li>☐ ¿Se reconoce como KRON sin leer el nombre (color, esquinas, sello)?</li>
<li>☐ ¿Una base y un acento? ¿El color corresponde al pilar?</li>
<li>☐ ¿El titular tiene 8 palabras o menos y no tapa la imagen?</li>
<li>☐ ¿La leyenda lleva la firma y 4 hashtags como máximo?</li>
<li>☐ ¿Hay una acción clara en la última placa (guardar, probar, escribir)?</li></ul>

<h2><span>08</span> Cómo usar el kit</h2>
<ul><li><b>En Atelier:</b> <code>marca.json</code> ya tiene <code>"kit": true</code>: el collage usa el logo como sello y las esquinas de corchete; la cabecera, el pie y la leyenda salen con tu marca.</li>
<li><b>Regenerar los archivos:</b> <code>node kit-marca/generar.js</code>, <code>node kit-marca/elementos.js</code> y <code>node kit-marca/guia.js</code>.</li>
<li><b>Mejor calidad del logo:</b> pásame el archivo original (vectorial o PNG grande) y se vuelve a trazar la K con precisión. Hoy sale de una imagen de 320 px.</li></ul>
</main></body></html>`;

fs.writeFileSync(path.join(__dirname, 'guia-de-marca.html'), html);
console.log('guia-de-marca.html escrita');
